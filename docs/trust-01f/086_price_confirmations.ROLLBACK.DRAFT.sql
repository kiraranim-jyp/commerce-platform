-- DRAFT ONLY. 확정 기록이 0행일 때만 그대로 실행한다. 행이 있으면 drop 대신 rename 으로 보존한다:
--   alter table price_confirmations rename to price_confirmations_rolled_back_<날짜>;
drop function if exists confirm_price(uuid,uuid,uuid,uuid,boolean,text,text,integer,jsonb,text,text,integer,timestamptz,jsonb,uuid[],text);
drop function if exists invalidate_price_confirmation(uuid,text);
drop table if exists price_confirmations;
drop function if exists price_confirmations_guard();
drop function if exists price_confirmations_no_truncate();
