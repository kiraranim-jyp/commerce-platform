import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
const sql = fs.readFileSync(process.argv[2], "utf8");
const rb = fs.readFileSync(process.argv[3], "utf8");
const db = new PGlite();
const res = []; const ok = (n, c) => res.push([c ? "PASS" : "FAIL", n]);
const expectErr = async (n, q, pat) => { try { await db.exec(q); ok(n + " (거부되지 않음)", false); } catch (e) { ok(n, !pat || new RegExp(pat).test(e.message)); } };
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;`);
// 운영 Supabase 기본 권한 재현(2026-12-15 읽기 전용 실측): 새 테이블·함수에 세 역할 전부 권한이 자동 부여된다.
await db.exec(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`);
// 확정 함수가 소유권을 확인하는 대상(스텁)
await db.exec(`create table product_snapshots (id uuid primary key, workspace_id uuid not null);
  insert into product_snapshots values ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222'),
    ('44444444-4444-4444-4444-444444444444','55555555-5555-5555-5555-555555555555');`);
await db.exec(sql);
const S="11111111-1111-1111-1111-111111111111", W="22222222-2222-2222-2222-222222222222", U="33333333-3333-3333-3333-333333333333";
const call = (price, a, status="UNRESOLVED", reason="NO_OBSERVATION", scope="PRODUCT", ch=null, method="MANUAL_ENTERED") =>
  `select confirm_price('${S}','${W}','${U}','${U}',false,'${scope}',${ch?`'${ch}'`:"null"},${price},'[]'::jsonb,'${status}',${reason?`'${reason}'`:"null"},${a??"null"},now(),'{}'::jsonb,'{}',${method===null?"null":`'${method}'`}) id`;
// service_role 로 함수 호출
await db.exec("set role service_role");
const r1 = await db.query(call(150000, 136490)); ok("미확인·A와 다른 가격 → 확정 생성", !!r1.rows[0].id);
await expectErr("미확인·확정가 = 서버 A → 거부", call(136490, 136490), "PC_PRICE_EQUALS_RECOMMENDED");
const r2 = await db.query(call(149000, 136490)); ok("재확정 → 새 행", r2.rows[0].id !== r1.rows[0].id);
const rows = (await db.query(`select id, validity_status, invalidation_reason from price_confirmations order by created_at, validity_status`)).rows;
ok("이전 행은 SUPERSEDED 로 보존(삭제·덮어쓰기 없음)", rows.length === 2 && rows.filter(r=>r.validity_status==="ACTIVE").length===1 && rows.some(r=>r.validity_status==="SUPERSEDED"&&r.invalidation_reason==="RECONFIRMED"));
const r3 = await db.query(call(120000, 136490, "UNRESOLVED", "NO_OBSERVATION", "CHANNEL", "coupang")); ok("채널 확정은 상품 확정과 별개로 공존", !!r3.rows[0].id && (await db.query(`select count(*)::int n from price_confirmations where validity_status='ACTIVE'`)).rows[0].n === 2);
const rv = await db.query(call(136490, 136490, "VERIFIED", null)); ok("원가 확인 상태에서는 A 와 같아도 기록 가능", !!rv.rows[0].id);
// TRUST-01F 마감(CPO ①) — 가격 선택 방식
await expectErr("선택 방식 누락 거부", call(151000, 136490, "UNRESOLVED", "NO_OBSERVATION", "PRODUCT", null, null), "PC_SELECTION_METHOD_INVALID");
await expectErr("허용되지 않은 선택 방식 거부", call(151000, 136490, "UNRESOLVED", "NO_OBSERVATION", "PRODUCT", null, "AUTO"), "PC_SELECTION_METHOD_INVALID");
await expectErr("권장가 적용인데 금액이 A 와 다름 → 거부", call(151000, 136490, "VERIFIED", null, "PRODUCT", null, "RECOMMENDED_APPLIED"), "PC_SELECTION_METHOD_INCONSISTENT");
await expectErr("원가 미확인 + 권장가 적용(A 와 같은 금액) → 거부", call(136490, 136490, "UNRESOLVED", "NO_OBSERVATION", "PRODUCT", null, "RECOMMENDED_APPLIED"), "PC_PRICE_EQUALS_RECOMMENDED");
const ra = await db.query(call(136490, 136490, "VERIFIED", null, "PRODUCT", null, "RECOMMENDED_APPLIED")); ok("원가 확인 + 권장가 적용(=A) → 기록", !!ra.rows[0].id && (await db.query(`select price_selection_method m from price_confirmations where id='${ra.rows[0].id}'`)).rows[0].m === "RECOMMENDED_APPLIED");
await expectErr("service_role 직접 INSERT 금지", `insert into price_confirmations(price_selection_method,snapshot_id,workspace_id,user_id,actor_user_id,scope,confirmed_price,currency,cost_verification_status,cost_unresolved_reason) values('MANUAL_ENTERED','${S}','${W}','${U}','${U}','PRODUCT',1,'KRW','UNRESOLVED','NO_OBSERVATION')`, "permission denied");
await expectErr("service_role 직접 UPDATE 금지", `update price_confirmations set confirmed_price=1`, "permission denied");
await expectErr("service_role 직접 DELETE 금지", `delete from price_confirmations`, "permission denied");
await expectErr("남의 workspace 스냅샷 확정 금지", call(150000, 136490).replace(`'${W}'`, "'55555555-5555-5555-5555-555555555555'"), "PC_SNAPSHOT_NOT_OWNED");
  await expectErr("없는 스냅샷 확정 금지", call(150000, 136490).replace(`'${S}'`, "'99999999-9999-9999-9999-999999999999'"), "PC_SNAPSHOT_NOT_OWNED");
  await expectErr("사용자 인자 누락 금지", call(150000, 136490).replace(`'${U}','${U}'`, "null,null"), "PC_ARGUMENT_REQUIRED");
  await expectErr("service_role TRUNCATE 금지", `truncate price_confirmations`, "permission denied|PC_APPEND_ONLY");
  ok("service_role SELECT 가능", (await db.query(`select count(*)::int n from price_confirmations`)).rows[0].n === 5);
for (const role of ["anon", "authenticated"]) {
  await db.exec(`reset role; set role ${role}`);
  await expectErr(`${role} SELECT 금지`, `select * from price_confirmations`, "permission denied");
  await expectErr(`${role} confirm_price 실행 금지`, call(150000, 136490), "permission denied");
  await expectErr(`${role} INSERT 금지`, `insert into price_confirmations(snapshot_id) values('${S}')`, "permission denied");
}
// 소유자(=superuser)조차 트리거가 막는다
await db.exec("reset role");
await expectErr("소유자라도 가격 칸 UPDATE 금지(트리거)", `update price_confirmations set confirmed_price=1 where validity_status='ACTIVE'`, "PC_APPEND_ONLY");
await expectErr("소유자라도 TRUNCATE 금지(문장 트리거)", `truncate price_confirmations`, "PC_APPEND_ONLY");
await expectErr("소유자라도 DELETE 금지(트리거)", `delete from price_confirmations`, "PC_APPEND_ONLY");
await expectErr("닫힌 행 재개방 금지", `update price_confirmations set validity_status='ACTIVE', invalidated_at=null, invalidation_reason=null where validity_status='SUPERSEDED'`, "PC_APPEND_ONLY");
await expectErr("ACTIVE 중복(동시 확정 모사) 금지", `insert into price_confirmations(price_selection_method,snapshot_id,workspace_id,user_id,actor_user_id,scope,confirmed_price,currency,cost_verification_status,cost_unresolved_reason) values('MANUAL_ENTERED','${S}','${W}','${U}','${U}','PRODUCT',777,'KRW','UNRESOLVED','NO_OBSERVATION')`, "price_confirmations_one_active");
await expectErr("미확인 + 확정가=A 는 테이블 제약으로도 금지", `insert into price_confirmations(price_selection_method,snapshot_id,workspace_id,user_id,actor_user_id,scope,channel,confirmed_price,currency,cost_verification_status,cost_unresolved_reason,server_recommended_price) values('MANUAL_ENTERED','${S}','${W}','${U}','${U}','CHANNEL','lotteon',5,'KRW','UNRESOLVED','NO_OBSERVATION',5)`, "pc_unresolved_not_equal_a");
await expectErr("권장가 적용 + A 와 다른 금액은 테이블 제약으로도 금지", `insert into price_confirmations(price_selection_method,snapshot_id,workspace_id,user_id,actor_user_id,scope,channel,confirmed_price,currency,cost_verification_status,server_recommended_price) values('RECOMMENDED_APPLIED','${S}','${W}','${U}','${U}','CHANNEL','coupang',5,'KRW','VERIFIED',6)`, "pc_recommended_applied_equals_a");
await expectErr("범위·채널 불일치 금지", `insert into price_confirmations(price_selection_method,snapshot_id,workspace_id,user_id,actor_user_id,scope,channel,confirmed_price,currency,cost_verification_status,cost_unresolved_reason) values('MANUAL_ENTERED','${S}','${W}','${U}','${U}','PRODUCT','coupang',5,'KRW','UNRESOLVED','NO_OBSERVATION')`, "pc_scope_channel");
await expectErr("미확인인데 사유 없음 금지", `insert into price_confirmations(price_selection_method,snapshot_id,workspace_id,user_id,actor_user_id,scope,channel,confirmed_price,currency,cost_verification_status) values('MANUAL_ENTERED','${S}','${W}','${U}','${U}','CHANNEL','smartstore',5,'KRW','UNRESOLVED')`, "pc_reason_matches_status");
await db.exec("set role service_role");
await db.query(`select invalidate_price_confirmation('${r3.rows[0].id}','PRICE_CHANGED')`);
ok("무효화는 함수로만, 사유와 함께", (await db.query(`select validity_status, invalidation_reason from price_confirmations where id='${r3.rows[0].id}'`)).rows[0].invalidation_reason === "PRICE_CHANGED");
await expectErr("무효화 사유 없으면 거부", `select invalidate_price_confirmation('${r2.rows[0].id}','  ')`, "PC_REASON_REQUIRED");
await db.exec("reset role");
await db.exec(rb);
ok("롤백 후 테이블·함수 없음", (await db.query(`select to_regclass('price_confirmations') t, (select count(*)::int from pg_proc where proname in ('confirm_price','invalidate_price_confirmation','price_confirmations_guard')) f`)).rows.every(r => r.t === null && r.f === 0));
await db.exec(sql);
ok("롤백 뒤 재적용 가능(멱등)", (await db.query(`select to_regclass('price_confirmations')::text t`)).rows[0].t === "price_confirmations");
for (const [s, n] of res) console.log(s, n);
console.log(res.filter(r => r[0] === "PASS").length + "/" + res.length);
