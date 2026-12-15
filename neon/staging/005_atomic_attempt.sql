-- Candidate staging migration; review before any hosted use.
set search_path to mirror_staging,pg_catalog;
create function portable_route_attempt(p_user uuid,p_key text,p_payload jsonb) returns jsonb language plpgsql as $$
declare old portable_operations%rowtype; attempt_id uuid; result jsonb;
begin
 insert into portable_operations(user_id,operation,request_key,payload) values(p_user,'attempt',p_key,p_payload) on conflict do nothing;
 if not found then
  select * into old from portable_operations where user_id=p_user and operation='attempt' and request_key=p_key;
  if old.payload is distinct from p_payload then raise exception 'idempotency_conflict'; end if;
  if old.response is null then raise exception 'request_incomplete'; end if;
  return old.response;
 end if;
 insert into portable_attempts(user_id,data) values(p_user,p_payload) returning id into attempt_id;
 result:=jsonb_build_object('id',attempt_id);
 update portable_operations set response=result where user_id=p_user and operation='attempt' and request_key=p_key;
 return result;
end $$;
revoke all on function portable_route_attempt(uuid,text,jsonb) from public;
grant execute on function portable_route_attempt(uuid,text,jsonb) to mirror_staging_runtime;
