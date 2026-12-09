# D15 + D16-B 통합 설계 — 형제 snapshot 식별 키

> 🔴 **설계 문서다. 구현 승인이 아니다.** CPO 가 키 구조를 확정했고(2026-12-10)
> 구현·migration·backfill 은 **별도 승인 대상** 이다.
> 🔴 **진입 문서가 아니다** — 현재 좌표는 `docs/START-HERE.md` 다.

---

## 0. 이 문서가 닫는 것 / 닫지 않는 것

```
🟢 닫는다    「같은 URL 에서 상품이 바뀐 경우」를 형제 묶기가 가르게 한다(D15)
             「최근 1000건」이라는 조회 천장을 제거한다(D16-B)
🔴 닫지 않는다 **URL 이 다른 같은 상품을 하나로 합치는 것** — 복합 키는 «두 URL 의 일치
             여부»를 보는 구조이고 상품의 영구 고유 ID 가 아니다(CPO 명시).
             그 자동 merge 는 `saveSnapshot` 주석이 금지한 영역이고 사람이 확인할 일이다.
🔴 닫지 않는다 로케일 정규식 범위(§7-b) · `product_id` 발급 정책
```

### 선행 실측 (근거 · 2026-12-10)

| | 값 |
|---|---|
| snapshot 전수 | **678** (workspace 4개) |
| 최대 workspace | **621 / 1000 (62.1%)** |
| 최대 (workspace, host) | **283** |
| 형제 그룹 | 78 — A 정상 반복 **77** · B 다른 상품 **1** · C 판정불가 **0** |
| `source_url` 부재 | **0** |
| `canonicalProduct.sourceUrl` 부재 | **0** |
| `product_id` 부재 | 🔴 **381 (56.2%)** — 그래서 키로 쓸 수 없다 |
| 복합 키 반사실 | A 보존 **77/77**(오분리 0) · B 분리 **1/1** · 적용률 **678/678** |

---

## 1. 키 구조 (CPO 확정)

```
KEY 1  source_url_key     = computeSourceUrlKey(product_snapshots.source_url)
KEY 2  canonical_url_key  = computeSourceUrlKey(workspace.canonicalProduct.sourceUrl)

형제 = 같은 workspace 안에서 **두 키가 모두 같은** snapshot
```

🔴 **복합 키에 넣지 않는 것** — 상품명 · 브랜드 · 상품코드 · `product_id`.
근거(반사실 실측): 브랜드 추가 → 같은 상품 **오분리 2** · 상품명 추가 → **오분리 7**
(셀러가 제목을 편집한다: 「[TEST] …」 · 「… Long Sleeve1」 · 한글 제목 추가) ·
`product_id` → **오분리 77**(「항상 새로 발급」 설계).

🔴 **정규화 owner 는 하나다** — 두 키 모두 `computeSourceUrlKey`. 두 번째 정규화 구현을
만들면 한쪽만 조용히 느슨해진다(이 트랙이 반복해 고친 함정).

---

## 2. 폴백 — canonical URL 이 없거나 파싱 실패일 때

```
canonical_url_key 가 null/빈값  ⟹ **KEY 1 단독** 으로 비교한다(= 현행 동작)
```

🟢 이 폴백은 **현행보다 느슨해지지 않는다**: 현행이 묶던 것을 그대로 묶고, KEY 2 가
있을 때만 **더 가른다**. 즉 변경 방향이 **엄격화 한쪽** 이다.
🟢 실측상 부재 **0/678** 이라 폴백은 «방어» 이고 운영 분기가 아니다.

🔴 **비대칭 쌍 처리** — 한쪽만 KEY 2 가 있으면? **KEY 1 로 비교한다**(= 묶는다).
가르는 쪽을 택하면 「모르는 것을 다른 상품이라고 단정」하는 것이고, 그것은
이 트랙의 「측정불가 ≠ 0」 원칙에 어긋난다. 🔴 대신 묶이면 **과다 차단** 방향이다.

---

## 3. migration (🔴 실행 승인 별건)

```sql
-- 085_snapshot_sibling_keys.sql  (초안 · 파일 생성도 승인 대상)
alter table product_snapshots add column if not exists source_url_key    text;
alter table product_snapshots add column if not exists canonical_url_key text;

-- 🔴 복합 인덱스 — 조회가 (workspace_id, source_url_key, canonical_url_key) 다
create index if not exists product_snapshots_sibling_key_idx
  on product_snapshots (workspace_id, source_url_key, canonical_url_key);

-- 🔴 폴백 조회(KEY 2 없음)를 위한 보조 인덱스
create index if not exists product_snapshots_source_key_idx
  on product_snapshots (workspace_id, source_url_key);

NOTIFY pgrst, 'reload schema';
```

🔴 **CHECK 제약을 걸지 않는다** — 키는 코드 산출물이고 어휘가 고정돼 있지 않다.
🔴 **NOT NULL 도 걸지 않는다** — backfill 전/파싱 실패 행이 존재할 수 있다.
🔴 **DEFAULT 를 넣지 않는다** — 「기본값이 있는 키」는 잘못된 묶기를 만든다.
🟢 `add column if not exists` + 조건부 인덱스 ⟹ 재실행 안전(084 와 같은 규약).

### 롤백

```
① 조회 경로 되돌리기  — `resolveSameSourceSnapshotIds` 한 곳(순수 비교) · 1 커밋 revert
② 인덱스 제거         — drop index if exists (둘)
③ 컬럼                — **남겨 둔다**(읽는 코드가 없으면 무해) · 지울 때는 drop column if exists
🟢 ①만으로 운영 동작이 완전히 현행으로 돌아간다 — ②③은 정리 작업이다
```

---

## 4. backfill (🔴 실행 승인 별건)

```
대상 678행 · 두 키를 «같은 함수» 로 계산한다
🔴 SQL 로 계산하지 않는다 — `computeSourceUrlKey` 는 JS 다(그것이 D16 절벽의 원인이었다)
   ⟹ 노드 스크립트가 행을 읽어 키를 계산하고 **id 로 update** 한다
🔴 정확성 게이트(backfill «전» 에 통과해야 한다):
   ⒜ 드라이런으로 678행의 두 키를 계산해 **기존 형제 집합과 전수 대조**
      (D16-C 하니스가 이미 그 모양이다 — 불일치 0 이어야 한다)
   ⒝ A 77 보존 · B 1 분리 재확인
   ⒞ 키가 null 이 되는 행 수를 센다(기대 0)
🔴 멱등 — 재실행해도 같은 값이어야 한다(순수 함수이므로 성립)
🔴 쓰기 범위 — 두 칸만. 다른 칸은 손대지 않는다
```

### 🔴 키가 없는 과거 레코드의 UNKNOWN 규약

```
조회가 `.eq("source_url_key", key)` 로 바뀌면 **키가 null 인 행은 결과에서 빠진다**
⟹ 🔴 backfill 이 미완이면 **중복 차단이 조용히 열린다**(가장 위험한 실패 모양)
🟢 그래서 조회 «전» 에 가드를 둔다:
     select count(*) where workspace_id = ? and source_url_key is null
     > 0 이면 → **UNKNOWN**(기존 안전 규약 그대로) · 로그로 사유를 남긴다
🔴 「없으면 없는 대로 간다」를 택하지 않는다 — 못 본 것을 「없다」로 읽는 그 함정이다
🟢 backfill 이 끝나면 그 카운트가 0 이 되어 가드가 발화하지 않는다
```

---

## 5. 신규 snapshot write 경로 (전수)

| 위치 | 하는 일 | 두 키 |
|---|---|---|
| `snapshot.ts:374` insert(정상) | 새 Job | 🔴 **둘 다 계산해 넣는다** |
| `snapshot.ts:380` insert(재시도) | 025 미적용 환경 폴백 | 🔴 **둘 다** · 🔴 컬럼 없으면 optional 로 빼는 기존 규약에 **맨 앞** 으로 둔다 |
| `snapshot.ts:329` update | `source_url` + `workspace` **통째 교체** | 🔴 **둘 다 재계산** |
| `snapshot.ts:414` duplicateSnapshot | workspace 복제 | 🔴 **둘 다 계산**(복사가 아니라 계산 — 원본이 낡았을 수 있다) |
| `snapshot.ts:509` saveSnapshotSearchRun | `workspace.searchRun` 만 | 🟢 canonicalProduct 불변 ⟹ 재계산 불필요(계약으로 잠근다) |
| `snapshot.ts:179` last_opened_at · `:460` status · `link-legacy:187` product_id | 키 입력과 무관 | 🟢 변경 없음 |

🔴 **원자성** — 두 키는 `source_url`/`workspace` 와 **같은 insert/update 문** 에 들어간다.
별 문장으로 쓰면 그 사이에 조회가 끼어 **키 없는 행이 보인다**.
🔴 **owner 하나** — 키 계산을 `saveSnapshot` 안의 작은 순수 함수 하나로 두고
세 write 분기가 **그것을 부른다**(분기마다 복제하면 반드시 갈라진다).

---

## 6. 조회 설계

```
① KEY 2 가 있는 주체
   .eq("workspace_id", ws).eq("source_url_key", k1).eq("canonical_url_key", k2)
② KEY 2 가 없는 주체(폴백)
   .eq("workspace_id", ws).eq("source_url_key", k1)
🟢 limit 과 host 선필터가 **필요 없어진다** — 읽는 행이 형제 수로 떨어진다
   (실측 최대 형제 그룹 **65행** · SQL 근사)
🔴 그래도 `SOURCE_SCAN_LIMIT` 을 **지우지 않는다** — 안전망으로 남기고, 포화하면
   여전히 UNKNOWN 이다. 「인덱스가 있으니 무한히 괜찮다」로 바꾸지 않는다
🔴 D16-C 의 host 선필터는 이 단계에서 **제거** 한다(역할이 끝난다)
```

---

## 7. 정규화 규칙이 바뀔 때

```
🔴 키는 **코드에 종속된 파생값** 이다 ⟹ `computeSourceUrlKey` 가 바뀌면 **전건 재계산** 이다
🟢 그래서 규칙 변경과 재backfill 을 «같은 작업» 으로 묶는다:
   ① 새 규칙 구현 → ② 드라이런 전수 대조(형제 집합 변화량을 «먼저» 본다)
   → ③ CPO 판정 → ④ 재backfill → ⑤ 배포
🔴 ②를 빼면 정규화 한 줄이 중복 차단 전체를 조용히 바꾼다
🟡 **(b) 지금 알려진 변경 후보 — 이 설계에 포함하지 않는다**
   `extractShopifyLocalePrefix` 가 `/^\/([a-z]{2}-[a-z]{2})\//i` 라 **2문자-2문자만** 벗긴다.
   실측 678행 중 **61건** 이 벗겨지지 않는다(`/fr/` 34 · `/en-int/` 27)이고,
   같은 상품이 두 키로 갈린 실례가 **1건**(b226ac114: 무로케일+en-kr **3** ↔ en-int **26**)이다.
   🔴 방향이 D15 와 **반대** 다 — 오차단이 아니라 **중복 등록의 구멍** 이다.
   🟢 실제 피해 **0**(양쪽 모두 SUBMITTED 0건 · 실측).
   🔴 정규화 owner 변경이라 **별도 추적 항목** 으로 올리고 여기서 고치지 않는다.
```

---

## 8. 중복 차단 ↔ 연결 복구의 책임 분리

```
묶기(공유)        resolveSameSourceSnapshotIds — **복합 키로 바뀌는 유일한 자리**
중복 차단          hasPriorSuccessfulAttempt → registration_attempts(status='SUBMITTED')
연결 복구          findSiblingChannelConnections → 🔴 **product_id 기반 그대로 둔다**(CPO 확정)
                  (`Boolean(row.product_id) && row.product_id !== ownProductId` 불변)
🟢 둘은 「같은 형제 목록」 위에서 **서로 다른 질문** 을 한다 — 목록 정의만 한 곳에서 바뀐다
🔴 카테고리 추천 캐시는 **이미** `canonicalProduct.sourceUrl` 한 축으로 돈다 ⟹ 변경 없음
   (이 변경은 세 소비처의 기준을 **같은 방향으로 모은다**)
```

---

## 9. 검증 계획 (구현 시)

```
계약  ⒜ A 77 그룹 보존 ⒝ B 1 그룹 분리 ⒞ 폴백(KEY 2 없음) = 현행 동작
      ⒟ 비대칭 쌍은 묶는다 ⒠ 키 null 행이 있으면 UNKNOWN ⒡ 세 write 분기가 키를 넣는다
      ⒢ saveSnapshotSearchRun 은 키를 바꾸지 않는다 ⒣ 연결 복구는 product_id 축 불변
음성  키 하나만 쓰도록 되돌리면 ⒝가 FAIL · 폴백을 지우면 ⒞가 FAIL ·
      null 가드를 지우면 ⒠가 FAIL · write 분기 하나를 빼면 ⒡가 FAIL
전수  678행 드라이런으로 **기존 형제 집합과 불일치 0** 을 확인한 «뒤» 에 backfill
```

---

## 10. 작업 순서 (CPO 승인 단위)

```
🟢 ① D16-C host 선필터          구현 완료(이 커밋) — 임시 완충책 · 283/1000
🔴 ② 이 설계 검토/승인           ← 지금
🔴 ③ migration 085 작성 + 드라이런 전수 대조    (파일 생성까지 · 실행 금지)
🔴 ④ write 경로 + 조회 경로 구현 + 계약/음성/회귀
🔴 ⑤ backfill 실행(운영 DB)      ← CEO/CPO 실행 영역
🔴 ⑥ 배포 → D16-C 선필터 제거 → 절벽 CLOSED
```

🔴 **단일 `source_url_key` 컬럼만 먼저 만드는 설계는 금지** (CPO 명시) — 그러면
D15 반영을 위해 컬럼과 backfill 을 **두 번** 하게 된다.
