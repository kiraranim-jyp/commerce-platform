-- 086_price_confirmations — TRUST-01F(CPO 승인 2026-12-15 · 운영 적용은 CPO 별도 승인 후)
-- 가격 확정 기록: 서버(service_role · confirm_price RPC)만 만든다. append-only · ACTIVE 는 (snapshot, scope, channel) 당 1건.
-- 검증: docs/trust-01f/pg-verify.mjs (운영 기본 권한 재현) · 롤백: docs/trust-01f/086_price_confirmations.ROLLBACK.DRAFT.sql
create table if not exists price_confirmations (
  id uuid primary key default gen_random_uuid(),
  -- FK 를 두지 않는다: on delete set null/cascade 는 UPDATE/DELETE 를 일으켜 append-only 를 깬다.
  -- 스냅샷이 사라지면 등록 route 가 스냅샷 로드에서 실패하므로 기록은 등록 근거가 될 수 없다(fail-closed).
  snapshot_id uuid not null,
  workspace_id uuid not null,
  user_id uuid not null,
  actor_user_id uuid not null,
  impersonated boolean not null default false,
  scope text not null check (scope in ('PRODUCT','CHANNEL')),
  channel text check (channel in ('smartstore','coupang','lotteon')),
  confirmed_price integer not null check (confirmed_price > 0),
  currency text not null check (currency = 'KRW'),
  option_prices jsonb not null default '[]'::jsonb check (jsonb_typeof(option_prices) = 'array'),
  cost_verification_status text not null check (cost_verification_status in ('VERIFIED','UNRESOLVED')),
  cost_unresolved_reason text check (cost_unresolved_reason in
    ('NO_OBSERVATION','LATEST_SOLD_OUT','SOURCE_PRICE_NOT_VERIFIED','LATEST_NO_PRICE','LOOKUP_FAILED','NO_COST_BASIS_ROW')),
  server_recommended_price integer,
  recommendation_currency text check (recommendation_currency is null or recommendation_currency = 'KRW'),
  recommendation_computed_at timestamptz,
  fx_snapshot jsonb,
  -- TRUST-01F 마감(CPO ①) — 셀러가 «어떤 경로로» 이 금액을 골랐는가(감사용). FieldSource 와 별개의 가격 선택 이력.
  price_selection_method text not null check (price_selection_method in ('MANUAL_ENTERED','RECOMMENDED_APPLIED')),
  evidence_observation_ids uuid[] not null default '{}',
  validity_status text not null default 'ACTIVE' check (validity_status in ('ACTIVE','SUPERSEDED','INVALIDATED')),
  invalidated_at timestamptz,
  invalidation_reason text,
  confirmed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint pc_scope_channel check ((scope = 'PRODUCT' and channel is null) or (scope = 'CHANNEL' and channel is not null)),
  constraint pc_reason_matches_status check (
    (cost_verification_status = 'VERIFIED' and cost_unresolved_reason is null) or
    (cost_verification_status = 'UNRESOLVED' and cost_unresolved_reason is not null)),
  constraint pc_unresolved_not_equal_a check (
    cost_verification_status <> 'UNRESOLVED' or server_recommended_price is null or confirmed_price <> server_recommended_price),
  -- 「권장가 적용」은 서버 A 와 같은 금액일 때만 그 이름을 가질 수 있다(원가 미확인이면 위 제약 때문에 애초에 불가).
  constraint pc_recommended_applied_equals_a check (
    price_selection_method <> 'RECOMMENDED_APPLIED' or (server_recommended_price is not null and confirmed_price = server_recommended_price)),
  constraint pc_invalidation_shape check (
    (validity_status = 'ACTIVE' and invalidated_at is null and invalidation_reason is null) or
    (validity_status <> 'ACTIVE' and invalidated_at is not null and invalidation_reason is not null))
);
create unique index if not exists price_confirmations_one_active
  on price_confirmations (snapshot_id, scope, coalesce(channel, '')) where validity_status = 'ACTIVE';
create index if not exists price_confirmations_snapshot_idx on price_confirmations (snapshot_id, created_at desc);

-- append-only: 유일한 변경은 ACTIVE → SUPERSEDED/INVALIDATED 1회(그 세 칸만). 삭제 금지.
create or replace function price_confirmations_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'PC_APPEND_ONLY: delete forbidden'; end if;
  if old.validity_status <> 'ACTIVE' then raise exception 'PC_APPEND_ONLY: row already closed'; end if;
  if new.validity_status not in ('SUPERSEDED','INVALIDATED') then raise exception 'PC_APPEND_ONLY: bad transition'; end if;
  if (to_jsonb(new) - array['validity_status','invalidated_at','invalidation_reason'])
     is distinct from (to_jsonb(old) - array['validity_status','invalidated_at','invalidation_reason']) then
    raise exception 'PC_APPEND_ONLY: only validity columns may change';
  end if;
  return new;
end $$;
create trigger price_confirmations_append_only before update or delete on price_confirmations
  for each row execute function price_confirmations_guard();

-- TRUNCATE 는 행 트리거를 타지 않는다 ⟹ 문장 트리거로 따로 막는다(운영 기본 권한이 TRUNCATE 까지 준다).
create or replace function price_confirmations_no_truncate() returns trigger language plpgsql as $$
begin
  raise exception 'PC_APPEND_ONLY: truncate forbidden';
end $$;
create trigger price_confirmations_no_truncate before truncate on price_confirmations
  for each statement execute function price_confirmations_no_truncate();

-- 확정은 이 함수 하나로만: 잠금 → 기존 ACTIVE 종료 → 새 행. 같은 트랜잭션.
create or replace function confirm_price(
  p_snapshot_id uuid, p_workspace_id uuid, p_user_id uuid, p_actor_user_id uuid, p_impersonated boolean,
  p_scope text, p_channel text, p_price integer, p_option_prices jsonb,
  p_cost_status text, p_cost_reason text,
  p_server_a integer, p_a_computed_at timestamptz, p_fx jsonb, p_evidence uuid[],
  p_selection_method text
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  -- 인자 검증 + 소유권: snapshot 이 그 workspace 의 것이어야 한다(서버 라우트 검사와 별개의 두 번째 방어선).
  if p_snapshot_id is null or p_workspace_id is null or p_user_id is null or p_actor_user_id is null then
    raise exception 'PC_ARGUMENT_REQUIRED';
  end if;
  if not exists (select 1 from product_snapshots where id = p_snapshot_id and workspace_id = p_workspace_id) then
    raise exception 'PC_SNAPSHOT_NOT_OWNED';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_snapshot_id::text || '|' || p_scope || '|' || coalesce(p_channel,''), 0));
  if p_cost_status = 'UNRESOLVED' and p_server_a is not null and p_price = p_server_a then
    raise exception 'PC_PRICE_EQUALS_RECOMMENDED';
  end if;
  if p_selection_method is null or p_selection_method not in ('MANUAL_ENTERED','RECOMMENDED_APPLIED') then
    raise exception 'PC_SELECTION_METHOD_INVALID';
  end if;
  if p_selection_method = 'RECOMMENDED_APPLIED' and (p_server_a is null or p_price <> p_server_a) then
    raise exception 'PC_SELECTION_METHOD_INCONSISTENT';
  end if;
  update price_confirmations
     set validity_status = 'SUPERSEDED', invalidated_at = now(), invalidation_reason = 'RECONFIRMED'
   where snapshot_id = p_snapshot_id and scope = p_scope and coalesce(channel,'') = coalesce(p_channel,'')
     and validity_status = 'ACTIVE';
  insert into price_confirmations (snapshot_id, workspace_id, user_id, actor_user_id, impersonated, scope, channel,
    confirmed_price, currency, option_prices, cost_verification_status, cost_unresolved_reason,
    server_recommended_price, recommendation_currency, recommendation_computed_at, fx_snapshot, evidence_observation_ids,
    price_selection_method)
  values (p_snapshot_id, p_workspace_id, p_user_id, p_actor_user_id, p_impersonated, p_scope, p_channel,
    p_price, 'KRW', coalesce(p_option_prices,'[]'::jsonb), p_cost_status, p_cost_reason,
    p_server_a, case when p_server_a is null then null else 'KRW' end, p_a_computed_at, p_fx, coalesce(p_evidence,'{}'),
    p_selection_method)
  returning id into v_id;
  return v_id;
end $$;

create or replace function invalidate_price_confirmation(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'PC_REASON_REQUIRED'; end if;
  update price_confirmations set validity_status = 'INVALIDATED', invalidated_at = now(), invalidation_reason = p_reason
   where id = p_id and validity_status = 'ACTIVE';
end $$;

alter table price_confirmations enable row level security;
revoke all on price_confirmations from public, anon, authenticated, service_role;
grant select on price_confirmations to service_role;          -- 쓰기는 함수로만
revoke all on function confirm_price(uuid,uuid,uuid,uuid,boolean,text,text,integer,jsonb,text,text,integer,timestamptz,jsonb,uuid[],text) from public, anon, authenticated;
revoke all on function invalidate_price_confirmation(uuid,text) from public, anon, authenticated;
grant execute on function confirm_price(uuid,uuid,uuid,uuid,boolean,text,text,integer,jsonb,text,text,integer,timestamptz,jsonb,uuid[],text) to service_role;
grant execute on function invalidate_price_confirmation(uuid,text) to service_role;
