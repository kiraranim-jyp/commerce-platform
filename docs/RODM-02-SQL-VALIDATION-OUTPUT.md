# RODM-02 SQL-VALIDATION — 실행 출력 (증거)

> 🔴 격리 PGlite 출력 그대로다. 운영 DB 접속 **0**.
> 재현: `PGLITE_DIR=<tmp>/pg node scripts/rodm-02-sql-validation-validation.mjs`

```
[env] PostgreSQL 19.0 (PGlite 0.6.3)  (🔴 운영 버전과 다를 수 있다)
[env] 질의 14개 · 이름 14개 — Q0 Q0b Q1 Q2 Q3 Q3b Q4 Q5 Q6 Q7 Q8 Q9 Q10 Q11
[ddl] 네 표 생성 완료
[parse] Q0  OK
[parse] Q0b  OK
[parse] Q1  OK
[parse] Q2  OK
[parse] Q3  OK
[parse] Q3b  OK
[parse] Q4  OK
[parse] Q5  OK
[parse] Q6  OK
[parse] Q7  OK
[parse] Q8  OK
[parse] Q9  OK
[parse] Q10  OK
[parse] Q11  OK
[parse] 실패 0 / 14
[seed] 스냅샷 14 · 등록부 4 · 링크 5 · 관측 7 (dangling 각 1 포함)

[run] Q0  행 1
    {"server_version_num":"190000","snapshots_total":14,"no_searchrun":2,"searchrun_not_object":2,"no_at":0,"at_not_string":1,"at_iso_utc":6,"at_iso_offset":1,"at_other":2}

[run] Q0b  행 1
    {"shape_ok":7,"shape_ok_and_castable":6,"shape_ok_not_castable":1,"castable_but_wrong_shape":0}

[run] Q1  행 1
    {"snapshots_total":14,"with_searchrun":12,"with_searchrun_at":10,"p1_since_1105":4,"p2_since_1207":3,"candidatepool_key_present":5,"candidatepool_object":5,"candidatepool_v1":5,"status_registered":0,"workspace_id_null":1}

[run] Q2  행 6
    {"producer":"WEB_SEARCH","runs_with_key":3,"non_numeric":1,"candidates_sum":"14","runs_nonzero":2}
    {"producer":"OVERSEAS_AUTO","runs_with_key":2,"non_numeric":0,"candidates_sum":"8","runs_nonzero":2}
    {"producer":"DOMESTIC_LISTING","runs_with_key":3,"non_numeric":0,"candidates_sum":"6","runs_nonzero":3}
    {"producer":"SELLER_URL","runs_with_key":2,"non_numeric":0,"candidates_sum":"2","runs_nonzero":2}
    {"producer":"REVIEWED_SAME","runs_with_key":2,"non_numeric":0,"candidates_sum":"0","runs_nonzero":0}
    {"producer":"GEMINI","runs_with_key":2,"non_numeric":0,"candidates_sum":"0","runs_nonzero":0}

[run] Q3  행 3
    {"market":"KR","runs_with_funnel":3,"rows_nonnumeric":1,"candidates":"10","same_cnt":"3","presumed_same_cnt":"4","similar_cnt":"2","conflict_cnt":"2","with_price":"4","same_or_presumed_with_price":"2"}
    {"market":"OVERSEAS","runs_with_funnel":2,"rows_nonnumeric":0,"candidates":"8","same_cnt":"0","presumed_same_cnt":"2","similar_cnt":"2","conflict_cnt":"0","with_price":"2","same_or_presumed_with_price":"0"}
    {"market":"UNKNOWN_MARKET","runs_with_funnel":2,"rows_nonnumeric":0,"candidates":"0","same_cnt":"0","presumed_same_cnt":"0","similar_cnt":"0","conflict_cnt":"0","with_price":"0","same_or_presumed_with_price":"0"}

[run] Q3b  행 1
    {"runs_with_weakdropped":4,"non_numeric":1,"weak_dropped_total":"7","runs_nonzero":3}

[run] Q4  행 2
    {"producer":"WEB_SEARCH","runs_with_producer":2,"rows_nonnumeric":1,"supplied":"20","accepted":"12","usable":"8","mi_eligible":"5","fetch_calls":"9","not_fetched_over_limit":"1","drop_input":"3","dropped_total":"8","already_candidate":"2"}
    {"producer":"DOMESTIC_LISTING","runs_with_producer":1,"rows_nonnumeric":0,"supplied":"6","accepted":"4","usable":"2","mi_eligible":"2","fetch_calls":"4","not_fetched_over_limit":"0","drop_input":"1","dropped_total":"2","already_candidate":"0"}

[run] Q5  행 5
    {"drop_reason":"NOT_PRODUCT_PAGE","runs_with_reason":1,"non_numeric":0,"dropped_urls":"5"}
    {"drop_reason":"UNREACHABLE","runs_with_reason":1,"non_numeric":0,"dropped_urls":"2"}
    {"drop_reason":"DUPLICATE_CANDIDATE","runs_with_reason":1,"non_numeric":0,"dropped_urls":"2"}
    {"drop_reason":"DUPLICATE_INPUT","runs_with_reason":1,"non_numeric":0,"dropped_urls":"1"}
    {"drop_reason":"X","runs_with_reason":1,"non_numeric":1,"dropped_urls":null}

[run] Q6  행 3
    {"label":"ALL","snapshots":14,"with_link":2,"with_domestic_obs":2,"with_link_and_obs":1,"link_but_no_obs":1,"obs_but_no_link":1,"with_krw_obs":2,"links_total":"4","domestic_obs_total":"5"}
    {"label":"P1_SINCE_1105","snapshots":4,"with_link":2,"with_domestic_obs":1,"with_link_and_obs":1,"link_but_no_obs":1,"obs_but_no_link":0,"with_krw_obs":1,"links_total":"4","domestic_obs_total":"4"}
    {"label":"P2_SINCE_1207","snapshots":3,"with_link":1,"with_domestic_obs":1,"with_link_and_obs":1,"link_but_no_obs":0,"obs_but_no_link":0,"with_krw_obs":1,"links_total":"3","domestic_obs_total":"4"}

[run] Q7  행 5
    {"match_type":"EXACT","match_truth":"(null)","verified":false,"status":"ACTIVE","links":1,"snapshots":1,"sources":1}
    {"match_type":"EXACT","match_truth":"EXACT_IDENTIFIER","verified":true,"status":"ACTIVE","links":1,"snapshots":1,"sources":1}
    {"match_type":"HIGH_CONFIDENCE","match_truth":"(null)","verified":false,"status":"ACTIVE","links":1,"snapshots":1,"sources":1}
    {"match_type":"NOT_MATCHED","match_truth":"(null)","verified":false,"status":"ACTIVE","links":1,"snapshots":1,"sources":1}
    {"match_type":"REVIEW_REQUIRED","match_truth":"SIMILAR","verified":false,"status":"PAUSED","links":1,"snapshots":1,"sources":1}

[run] Q8  행 2
    {"source":"DOMESTIC_SHOP","currency":"KRW","observations":6,"snapshots":3,"price_amount_null":0,"price_krw_null":1,"exchange_rate_null":6,"first_checked_at":"2026-12-11T05:15:33.873Z","last_checked_at":"2026-12-11T05:15:33.879Z"}
    {"source":"SELLER_ORIGIN","currency":"EUR","observations":1,"snapshots":1,"price_amount_null":0,"price_krw_null":0,"exchange_rate_null":1,"first_checked_at":"2026-12-11T05:15:33.878Z","last_checked_at":"2026-12-11T05:15:33.878Z"}

[run] Q9  행 2
    {"tbl":"domestic_product_links","rows_total":5,"snapshot_id_null":0,"dangling_snapshot":1}
    {"tbl":"price_observations","rows_total":7,"snapshot_id_null":0,"dangling_snapshot":1}

[run] Q10  행 5
    {"analysis_week":"2026-09-28T00:00:00.000Z","snapshots":1,"with_link":0,"with_domestic_obs":1,"with_candidatepool":1}
    {"analysis_week":"2026-11-02T00:00:00.000Z","snapshots":1,"with_link":0,"with_domestic_obs":0,"with_candidatepool":1}
    {"analysis_week":"2026-11-16T00:00:00.000Z","snapshots":1,"with_link":1,"with_domestic_obs":0,"with_candidatepool":0}
    {"analysis_week":"2026-12-07T00:00:00.000Z","snapshots":3,"with_link":1,"with_domestic_obs":1,"with_candidatepool":3}
    {"analysis_week":null,"snapshots":1,"with_link":0,"with_domestic_obs":0,"with_candidatepool":0}

[run] Q11  행 4
    {"collection_strategy":"AUTO_API","enabled":true,"sources":1,"sources_with_links":1,"links":"2","snapshot_link_pairs":"2"}
    {"collection_strategy":"AUTO_SCRAPE","enabled":true,"sources":1,"sources_with_links":1,"links":"2","snapshot_link_pairs":"2"}
    {"collection_strategy":"MANUAL","enabled":true,"sources":1,"sources_with_links":1,"links":"1","snapshot_link_pairs":"1"}
    {"collection_strategy":"NOT_AVAILABLE","enabled":false,"sources":1,"sources_with_links":0,"links":"0","snapshot_link_pairs":"0"}

[run] 실패 0 / 14

──────── 단언 ────────
PASS  Q0 전수 = 스냅샷 수  [14]
PASS  Q0 searchRun 없음 2건(EMPTY_WS·SR_NULL)  [2]
PASS  Q0 객체 아님 2건(null·문자열)  [2]
PASS  Q0 at 문자열 아님 1건(숫자)  [1]
PASS  Q0 UTC 형식 6건(🔴 IMPOSSIBLE 도 «모양» 은 맞다)  [6]
PASS  Q0 오프셋 형식 1건  [1]
PASS  🔴 Q0 at_other ≥ 2 — 잘못된 문자열을 «그 외» 로 잡는다  [2 (BAD_STRING·BAD_RANGE)]
PASS  Q0b 모양 맞음 7건(UTC 6 + 오프셋 1)  [7]
PASS  🔵 Q0b 모양은 맞지만 **캐스트 불가 1건**(2026-02-30) — 정규식만으로는 달력을 못 막는다  [1]
PASS  Q0b 캐스트되는데 모양이 틀린 것 0건  [0]
PASS  Q1 P1 = 4건(FANOUT·P1_ONLY·TYPE_MISMATCH·FUNNEL_BAD) — 🔵 OFFSET_TRAP 은 UTC 로 P1 «밖» 이고 IMPOSSIBLE 은 캐스트 불가라 제외된다  [4]
PASS  Q1 P2 = 3건(FANOUT·TYPE_MISMATCH·FUNNEL_BAD)  [3]
PASS  🔴🔴 **텍스트 비교는 틀린다** — 오프셋·쓰레기 문자열을 P1 안으로 들인다  [텍스트 7 ↔ timestamptz 4]
PASS  Q6 링크 합 = 4(FANOUT 3 + P1_ONLY 1) — 🔴 dangling 1 은 조인 밖이라 세지지 않는다(Q9 가 센다)  [4]
PASS  🔵 Q6 국내 관측 합 = 5(FANOUT 4 + BEFORE_P1 1) — **12 가 아니다**  [5]
PASS  Q6 링크 있고 관측 없음 = 1(P1_ONLY)  [1]
PASS  Q6 관측 있고 링크 없음 = 1(BEFORE_P1)  [1]
PASS  Q9 링크 NULL 고아 0(NOT NULL 이 막는다)  [0]
PASS  🔵 Q9 링크 dangling 1 — FK 가 없어 실재한다  [1]
PASS  Q9 관측 dangling 1  [1]
PASS  Q2 WEB_SEARCH non_numeric = 1(문자열 'abc')  [1]
PASS  Q3b non_numeric = 1(weakDropped 가 "x") — 🔴 가드 전에는 이 캐스트가 질의를 죽였다  [1]
PASS  Q3b 합 = 7(FANOUT 3 + P1_ONLY 3 + FUNNEL_BAD 1)  [7]
PASS  🔵 Q3 rows_nonnumeric = 1(FUNNEL_BAD) — **고정 키 손상을 세고 질의는 죽지 않는다**  [1]
PASS  🔵 Q4 rows_nonnumeric = 1(FUNNEL_BAD 의 supplied 가 "z")  [1]
PASS  Q5 non_numeric 합 ≥ 1(dropReasons 값이 문자열)  [[["NOT_PRODUCT_PAGE",0],["UNREACHABLE",0],["DUPLICATE_CANDIDATE",0],["DUPLICATE_INPUT",0],["X",1]]]
PASS  Q8 SELLER_ORIGIN 이 별 행으로 나온다(국내와 섞이지 않는다)  [["DOMESTIC_SHOP","SELLER_ORIGIN"]]

요약 — 파싱 실패 0 · 실행 실패 0 · 단언 실패 0 / 27
```
