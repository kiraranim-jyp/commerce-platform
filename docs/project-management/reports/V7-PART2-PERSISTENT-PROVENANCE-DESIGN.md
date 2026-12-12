# V7 PART 2·3 — 영속 근거축 schema 설계 · migration 사전 검증 · 계약 설계

> 🔴 **이 단계에서 실행하지 않은 것**: migration **0** · schema 변경 **0** · 운영 DB 쓰기 **0** ·
> backfill **0** · Production secret 복제 **0** · Preview 에 운영 DB 연결 **0** · 운영 코드 변경 **0**.
> 🟢 사전 검증은 **격리 Postgres(PGlite · WASM · 네트워크 0 · Docker 0)** 에서만 했다.

---

## 2-A. 실제 owner (코드 기준 · 추측 없음)

| 축 | owner | 위치 |
|---|---|---|
| schema | `029_domestic_price_sources.sql` (+030 `match_truth` · 055 `cross_seller_verdict` · 056 `vision_*`) | `packages/database/prisma/migrations_manual/` |
| 타입 | `DomesticProductLink` | `apps/admin/src/app/api/domestic-price-sources/_lib/domestic-product-link.ts:102` |
| 생성·갱신(upsert) | `upsertDomesticProductLink` | 같은 파일 `:271` — 🟢 **쓰기 경로는 이것 하나** |
| upsert 유일 호출부 | 국내 판정 루프 | `run-domestic-price-check.ts:2625` |
| 수정(사람 승인) | `updateDomesticProductLink` | `:389` — `verified` · `status` 만 · 🟢 사람이 켤 때 `match_reasons` 에 **「사람 확인: 」** 한 줄 |
| 조회 | `listDomesticProductLinks(snapshotId)` `:221` · `listVerifiedActiveDomesticLinks()` `:427` | |
| tier 매핑 | `priceTierFromLink({matchTruth, verified})` `:86` | 🔴 이 식은 **건드리지 않는다** |
| 가격 집계 | `market-intelligence.ts:381`(`linkBasisBySourceId`) · `:397`(자격 게이트) | S2-1 ② |
| 근거축 생성 | `withConfidence` → `crossSellerAxes` | `match.ts:677` · 타입 `types.ts:136` |
| 근거축 소비 | 일시 축 basis 해석 | `run-domestic-price-check.ts:2543` |
| 셀러 확정 저장 | ⒜ `domestic_product_links.verified`/`match_reasons` ⒝ `candidate_reviews.human_verdict`(079) | 🔴 **둘이 join 되지 않는다**(V6-Q4 = 0건) |

🔴 **`crossSellerAxes` 의 수명** — 생성 `:677` → 소비 `:2543` → 🔴 **같은 스코프의 `:2625`
upsert 입력에 그 칸이 없다** ⟹ 응답이 끝나면 사라진다. `candidate_reviews`(079/081) 복원
칸에도 없다. 🟢 그래서 **값을 새로 계산할 필요가 없다 — 이미 손에 있는 것을 흘려보내고 있을 뿐이다.**

---

## 🔴🔴 2-A-b. 설계 전에 **내 v6 보고의 오류를 정정한다**

운영 6 모양을 자격 owner 에 **직접 넣어** 실행한 결과(일회성 확인 · 코드 변경 0):

```
STRONG_IDENTIFIER / verified=true  →  **SELLER_CONFIRMED**   자격 🟢
EXACT_IDENTIFIER  / verified=true  →  **SELLER_CONFIRMED**   자격 🟢
null              / verified=true  →  SELLER_CONFIRMED       자격 🟢
TEXT_CONFIRMED    / verified=false →  NAME_ONLY              자격 🔴
null              / verified=false →  NOT_SAME               자격 🔴
SIMILAR           / verified=false →  NOT_SAME               자격 🔴
```

```
🔴 **V6_FINAL_REPORT 의 표가 그 세 줄을 `CODE_CONFIRMED` 로 적었다 — 틀렸다.**
   `resolveDomesticAggregationBasis` 는 `verified === true` 를 **matchTruth 보다 먼저** 보고
   거기서 반환한다 ⟹ 식별자 근거가 있어도 **`SELLER_CONFIRMED` 로 적힌다**.
🟢 자격 결과(213 → 유효 194 · 제외 19)는 **바뀌지 않는다** — 두 값 다 통과하기 때문이다.
```

🔴🔴 **그런데 이름 자체가 사실과 다르다** — `verified = true` 는 **엔진이 켠다**:
```
decideCandidateEvidence → decision === "auto_confirm" → { verified: true }
  (run-domestic-price-check.ts:777 · `toDomesticMatchType` 의 `autoVerified`)
⟹ 운영 실측에서 식별자 행 **54/54 가 verified=true** 인 이유가 그것이다(사람이 54건을 누른 것이 아니다)
🟢 사람이 켠 것과 엔진이 켠 것을 가르는 **유일한 근거** 는 `match_reasons` 의 「사람 확인: 」
   표식이고(Phase D 주석이 그렇게 적어 뒀다) 🔴 그것은 **문자열** 이라 CPO 가 근거 재해석을 금지했다
⟹ 🔵 **그래서 CPO 가 요구한 「출처」 축이 정확히 이 구멍을 메운다.**
   `verified` 한 칸으로는 **「엔진 자동확정」과 「셀러 확정」을 구분할 수 없다.**
```

🔴 `CODE_CONFIRMED` 가 **운영 영속 축에서 한 번도 산출되지 않는다**(54행이 전부 `verified=true`
라 앞에서 반환된다) ⟹ 지금 영속 축의 실효 어휘는 **세 값**(`SELLER_CONFIRMED` · `NAME_ONLY` ·
`NOT_SAME`)이고 **그 첫 값이 사실을 잘못 말한다**.

🟡 **권고(구현은 CPO 승인 뒤)** — 자격 해석기의 **우선순위를 「근거 먼저, 사람 나중」으로** 바꾸고
출처를 따로 적는다. 🔴 자격 «결과» 는 한 건도 바뀌지 않는다(두 값 다 통과) ⟹ **표시·보고만 정확해진다.**

---

## 2-B. 저장해야 할 정보 — **두 축** (CPO 지시 그대로)

### 축 ① `aggregation_basis` — 집계 자격 근거

🔴 **새 어휘를 만들지 않는다** — 운영 owner `DomesticAggregationBasis` 다섯 값 그대로다.

| D1 근거 | 저장 값 | 가격 집계 |
|---|---|---|
| 브랜드+품번 | `CODE_CONFIRMED` | 🟢 포함 |
| 브랜드+상품명 | `NAME_ONLY` | 🔴 셀러 확인 전 제외 |
| 브랜드+품번+상품명 | `CODE_CONFIRMED` | 🟢 포함 |
| 셀러 확정 | `SELLER_CONFIRMED` | 🟢 포함 |
| 셀러가 다른 상품으로 확정 | `SELLER_DIFFERENT` | 🔴 제외 |
| 동일상품 근거 없음 | `NOT_SAME` | 🔴 제외 |
| **미확인·불명** | **`null`** | 🔴 보수적 제외(폴백) |

🔴 **CPO 표의 1행과 3행이 한 값으로 합쳐진다** — 자격 결과가 **동일** 해서다. 둘을 가르려면
여섯 번째 어휘(`CODE_AND_NAME_CONFIRMED`)가 필요하고 그것은 **같은 결정을 가리키는 두 번째 어휘**다
(헌장 §4-D 의 「동일 의미 상태 중복 생성 금지」). 🟡 보고용으로 꼭 갈라야 하면 **세 번째 칸**
(발화 축 `text[]`)이고 그것은 CPO 선택 사항이다 — 🔴 **CTO 가 임의로 넣지 않았다.**

🔴 **`null` 과 `NOT_SAME` 을 합치지 않는다** — `null` = 「이 행을 자격 해석기로 **본 적이 없다**」 ·
`NOT_SAME` = 「해석기가 **보고** 근거가 없다고 결론냈다」. 055 가 같은 이유로 그 둘을 갈라 뒀다.

### 축 ② `aggregation_basis_source` — 그 근거를 **누가** 말했는가

| 값 | 뜻 | 실제 출처 |
|---|---|---|
| `JUDGEMENT_EVIDENCE` | 판정기의 근거축·식별자 | `crossSellerAxes`(match.ts:677) · `matchTruth` |
| `JUDGEMENT_AUTO_CONFIRM` | 🔴 **엔진 자동 확정** | `decideCandidateEvidence` → `auto_confirm` → `verified=true` |
| `SELLER_REVIEW` | 사람이 화면에서 확정 | `updateDomesticProductLink`(「사람 확인: 」) · `candidate_reviews.human_verdict` |
| `UNRESOLVED` | 행을 쓰면서도 출처를 특정할 수 없었다 | — |
| `null` | 본 적이 없다 | 기존 행 |

🔴 **AI 추정·문자열 추론으로 과거 근거를 만들지 않는다** — 기존 행은 전부 `null` 이다.

---

## 2-C. 기존 데이터 호환성

```
🟢 기존 90행 → 두 칸 **null**(backfill 0 · PGlite 검증 B-3 가 그것을 단언한다)
🟢 읽기 폴백 — market-intelligence.ts:381 을
     `l.aggregationBasis ?? resolveDomesticAggregationBasis({ matchTruth, verified })`
   로 둔다 ⟹ 🔴 **기존 행의 동작이 한 글자도 바뀌지 않는다**(지금과 같은 보수적 경로)
🟢 새 데이터부터 정확한 근거가 쌓인다 — 030(`match_truth`)이 쓴 그 방식 그대로
   (「재검색이 그 행을 다시 갱신할 때 자연히 채워진다」)
🔴 unknown(`null`)의 D1 포함 여부 — **보수적 제외** 다. 🔴 「모른다」를 「포함」으로 읽지 않는다
🔴 판정과 자격의 분리 유지 — 이 두 칸은 `match_truth`·`verified`·`cross_seller_verdict` 를
   **덮지 않는다**. `priceTierFromLink` 입력도 **그대로** 다
🔴 소급 복원은 **불가** 다(V6 실측 — 자격이 갈리는 12건 중 코드 칸 보유 2건) ⟹
   과거 행은 영구히 `null` 이고, 화면은 그 상태를 **「가격대 확정 불가」** 로 말한다(기존 owner)
```

---

## 2-D. migration 사전 설계 · **격리 Postgres 검증 15/15 통과**

초안 [V7-MIGRATION-084-DRAFT.sql](./V7-MIGRATION-084-DRAFT.sql) ·
되돌리기 [V7-MIGRATION-084-ROLLBACK.sql](./V7-MIGRATION-084-ROLLBACK.sql) ·
검증기 `scripts/v7-migration-084-prevalidate.mjs`

```
적용 위치   승인되면 packages/database/prisma/migrations_manual/084_… (083 이 마지막 · 084 비어 있다)
            🔴 이 저장소의 migration 은 **사람이 손으로** 적용한다 — 자동 적용 경로가 없다
nullable    둘 다 **nullable · default 없음** 🔴 default 를 주면 그 순간 **전 행이 그 값** 이 된다(= backfill)
check       어휘 밖 값 거부 · `null` 허용 · `do $$ … pg_constraint` 가드로 **멱등**
index       **추가하지 않는다** — 읽기는 `domestic_product_links_snapshot_idx` 로 스냅샷을 좁힌 뒤
            행마다 읽는다(이 칸으로 거르는 질의가 없다). 생기면 그때 별도 migration
lock·영향   `ADD COLUMN`(default 없음)은 **메타데이터 변경** 이고 테이블을 다시 쓰지 않는다 ·
            `ADD CONSTRAINT CHECK` 는 검증 스캔이 있다 — 🟢 **전수 90행** 이라 사실상 즉시다
            (🔴 수만 행 규모면 `NOT VALID` → `VALIDATE` 분리를 권고했을 자리다 · 지금은 불필요)
쓰기 경로   변경 범위 **1곳** — `upsertDomesticProductLink` 입력에 optional 칸 둘 추가 +
            `:2625` 에서 **이미 만든 basis** 를 넘긴다(새 계산 0 · 055/056 선례대로
            `undefined` 면 **칸 자체를 넣지 않는다** = 기존 값을 덮지 않는다)
읽기 경로   변경 범위 **1곳** — `market-intelligence.ts:381` 폴백 한 줄 + 타입 매핑 2칸
```

### 격리 검증 결과 (PGlite · 운영 실측 90행 분포를 심고 돌렸다)

| | 검사 | 결과 |
|---|---|---|
| A-1 | 초안에 `update`/`delete`/`insert`/`drop` 이 **없다** | 🟢 |
| A-2 | 운영 6 모양 90행을 심었다 | 🟢 |
| B-1 | 초안이 오류 없이 적용된다 | 🟢 |
| B-2 | 칸 둘 · **둘 다 nullable text** | 🟢 |
| B-3 | 🔴 **backfill 0** — 90행 전부 `null` 유지 | 🟢 |
| C-1~C-4 | 합법 5값·4출처 통과 · **어휘 밖 값 둘 다 거부** | 🟢 |
| D-1~D-3 | **두 번 적용해도** 오류 0 · 칸 2 · 제약 2(중복 생성 없음) | 🟢 |
| E-1 | 운영 검증 질의 V1~V4 가 전부 돈다 | 🟢 |
| F-1 | 되돌리기가 칸·제약만 떼고 **90행을 남긴다** | 🟢 |
| F-2 | 되돌리기도 멱등 | 🟢 |

```
🔴 **증명되지 않는 것** — 운영은 **PostgreSQL 17.6**(`server_version_num=170006` · 읽기 전용 실측)이고
   PGlite 는 **19.0** 이다. 쓰인 구문은 둘 다에 있지만 **버전 차이가 없다는 증명은 아니다.**
   그리고 운영 규모의 lock 시간·실행 계획·Supabase 고유 설정(풀러·역할·소유권)은 여기서 재지 못한다.
```

### migration 후 검증 질의 (운영에서 그대로 쓴다)

```sql
-- V1 칸이 생겼는가 · nullable 인가
select column_name, data_type, is_nullable from information_schema.columns
 where table_name = 'domestic_product_links' and column_name like 'aggregation_basis%' order by 1;
-- V2 🔴 backfill 0 증명 — basis_set · src_set 이 **0** 이어야 한다
select count(*) as total, count(aggregation_basis) as basis_set,
       count(aggregation_basis_source) as src_set from domestic_product_links;
-- V3 제약이 사는가
select conname, pg_get_constraintdef(oid) from pg_constraint
 where conname like 'domestic_product_links_aggregation_basis%' order by 1;
-- V4 쓰기 시작 뒤 분포(되돌리기 전에도 이 값을 떠 둔다)
select coalesce(aggregation_basis,'(null)') as basis,
       coalesce(aggregation_basis_source,'(null)') as source, count(*) as n
  from domestic_product_links group by 1, 2 order by 3 desc;
```

---

## PART 3 — 계약 및 테스트 설계 (🔴 이번에 **구현하지 않았다**)

유지할 정책표는 CPO v7 PART 3 그대로다(근거 불명 → **보수적 제외** · 기존 판정 보존).

### 필수 계약 13 (CPO 목록 1:1)

| # | 계약 | 축 | 근거/주의 |
|---|---|---|---|
| 1 | D1 근거 조합 전수 | 순수 | 🟢 **이미 있다** — S2-1 A ①~⑨ (재구현 금지) |
| 2 | 근거 출처 누락(`source` 없이 `basis` 만) | 순수 | 🔴 자격을 **주지 않는다**(출처 없는 근거를 신뢰하지 않는다) |
| 3 | unknown 기존 링크(두 칸 `null`) | 순수 | 폴백 경로 · 🔴 **지금 동작과 동일** 해야 한다 |
| 4 | 기존 링크 `null` 폴백 | 배선 | `market-intelligence.ts:381` 이 `??` 로 **owner 를 부른다** |
| 5 | 신규 링크 저장 | 저장 | `undefined` 면 **칸을 넣지 않는다**(055/056 선례) |
| 6 | 영속화 후 재조회 | 저장+조회 | 쓴 값이 타입 매핑을 통해 **그대로** 돌아온다 |
| 7 | 중복 링크 | 저장 | `(snapshot_id, source_id)` unique → 갱신이고 **행이 늘지 않는다** |
| 8 | 일시 ↔ 영속 자격 **일치** | 교차 | 🔴 같은 입력이면 **같은 basis** — owner 가 하나임을 단언 |
| 9 | 셀러 확정 뒤 자격 변경 | 행동 | `verified` → `SELLER_REVIEW` · 🔴 **엔진 자동확정과 구분** 돼야 한다(2-A-b) |
| 10 | 판정 ↔ 자격 독립성 | 행동 | `match_truth`·`priceTierFromLink` **불변** |
| 11 | 유효 관측 **0건** | 행동 | 🟢 **이미 있다** — S2-1 E-1(가격대 문장 `null`) |
| 12 | 유효 관측 **1건** | 행동 | 🟢 **이미 있다** — S2-1 E-2(「가격대 확정 불가」 · 범위 기호 없음) |
| 13 | 유효 관측 **2건 이상** | 행동 | 🔴 **없다** — 신규(`BAND` · 같은 금액 둘은 `SINGLE` 유지) |

🟢 **재구현하지 않는다** — 1·11·12 는 현재 31 계약 안에 있다. 신규는 **2·3·4·5·6·7·8·9·10·13 열 건**.

### 변이(자격 완화·근거 위조가 막히는지)

```
V-a 저장 칸을 무시하고 늘 폴백만 쓴다            → 계약 4·6 FAIL 해야 한다
V-b 폴백을 제거한다(`null` 을 그대로 자격으로)    → 계약 3 FAIL
V-c `null` 을 포함으로 바꾼다                    → 계약 3 FAIL (보수적 제외 위반)
V-d `NAME_ONLY` 를 자격에 넣는다                 → 다수 FAIL (v6 V3 가 **7 FAIL** 로 이미 확인)
V-e 출처 없이 자격을 준다                        → 계약 2 FAIL
V-f migration 에 backfill(UPDATE)을 더한다        → PGlite A-1 · 계약 5 FAIL
V-g 엔진 자동확정을 `SELLER_REVIEW` 로 적는다      → 계약 9 FAIL
V-h `priceTierFromLink` 에 새 칸을 입력한다        → 계약 10 FAIL (판정·자격 분리 위반)
```

---

## PART 4 — 구현 영향 범위 · 작업량 산정 (🔴 승인 대기)

```
migration        1 파일(초안 완성 · 검증 완료)                              — 사람이 적용
운영 코드        **3 파일 · 약 +40줄**
                 ⒜ domestic-product-link.ts  — 입력 타입 2칸 · row 2줄 · 매핑 2줄 · 타입 2칸
                 ⒝ run-domestic-price-check.ts:2625 — 인자 2줄(**이미 만든 값** 을 넘긴다)
                 ⒞ market-intelligence.ts:381 — 폴백 `??` 한 줄
                 🔵 (별건 권고) 자격 해석기 우선순위 「근거 먼저」 + 출처 분리 — **자격 결과 불변**
계약             신규 **10**(위 표) · 기존 31 유지 · 변이 **8**
회귀             전수 1회(≈6분) · typecheck · build
검증             PGlite 사전검증 재실행 → 적용 → V1~V4 → 재검색 1건으로 쓰기 확인
🔴 **이 WU 에서 하지 않은 것** — migration 적용 · 운영 코드 수정 · backfill · 운영 데이터 수정
```
