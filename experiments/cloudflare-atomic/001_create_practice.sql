-- EXPERIMENTAL LOCAL-ONLY MIGRATION. Do not apply to hosted or production databases.
-- Prerequisites: migrations 0001, 0005, 0007 and 0009; auth.uid(); authenticated role.
-- The application and Worker do not call this function.
create table public.mirror_beta_create_requests (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_key text not null check (request_key ~ '^[A-Za-z0-9_-]{16,128}$'),
  payload jsonb not null,
  interview_id uuid references public.mirror_interviews(id) on delete cascade,
  response jsonb,
  primary key (user_id, request_key)
);
alter table public.mirror_beta_create_requests enable row level security;
revoke all on public.mirror_beta_create_requests from public, anon, authenticated;

-- SECURITY DEFINER is necessary to keep the ledger inaccessible directly to callers.
-- The function owner must be a trusted migration role, not a login role. Never grant
-- this function to anon. Every referenced object is qualified and identity is auth.uid().
create function public.mirror_beta_create_practice(
  p_request_key text, p_workspace text, p_role text, p_industry text,
  p_opening_question text, p_target_id uuid default null
) returns jsonb language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_user uuid := auth.uid();
  v_payload jsonb;
  v_previous public.mirror_beta_create_requests%rowtype;
  v_interview public.mirror_interviews%rowtype;
  v_response jsonb;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_request_key is null or p_request_key !~ '^[A-Za-z0-9_-]{16,128}$'
    or p_workspace is null or length(p_workspace) > 200
    or p_role is null or length(btrim(p_role)) not between 1 and 120
    or (p_industry is not null and length(btrim(p_industry)) > 120)
    or p_opening_question is null or length(btrim(p_opening_question)) not between 8 and 500
  then raise exception 'invalid_request' using errcode = '22023'; end if;
  if not exists (select 1 from public.mirror_workspaces w where w.slug = p_workspace and w.user_id = v_user)
  then raise exception 'workspace_not_found' using errcode = '42501'; end if;
  if p_target_id is not null and not exists (
    select 1 from public.mirror_targets t where t.id = p_target_id and t.user_id = v_user and t.workspace_id = p_workspace
  ) then raise exception 'target_not_found' using errcode = '42501'; end if;
  v_payload := jsonb_build_object('version', 1, 'workspace', p_workspace, 'role', btrim(p_role),
    'industry', case when p_industry is null then null else btrim(p_industry) end,
    'openingQuestion', btrim(p_opening_question), 'targetId', p_target_id);
  insert into public.mirror_beta_create_requests(user_id, request_key, payload)
    values (v_user, p_request_key, v_payload) on conflict (user_id, request_key) do nothing;
  if not found then
    select * into v_previous from public.mirror_beta_create_requests
      where user_id = v_user and request_key = p_request_key;
    if v_previous.payload is distinct from v_payload then
      raise exception 'idempotency_conflict' using errcode = '23505';
    end if;
    if v_previous.response is null then raise exception 'request_incomplete' using errcode = '55000'; end if;
    return v_previous.response;
  end if;
  insert into public.mirror_interviews(workspace_id, user_id, role, industry, status, asked_questions, kind, target_id)
    values (p_workspace, v_user, btrim(p_role), case when p_industry is null then null else btrim(p_industry) end,
      'in_progress', jsonb_build_array(btrim(p_opening_question)), 'practice', p_target_id)
    returning * into v_interview;
  v_response := jsonb_build_object('id', v_interview.id, 'role', v_interview.role,
    'status', v_interview.status, 'createdAt', v_interview.created_at,
    'openingQuestion', v_interview.asked_questions->>0, 'targetId', v_interview.target_id);
  update public.mirror_beta_create_requests set interview_id = v_interview.id, response = v_response
    where user_id = v_user and request_key = p_request_key;
  return v_response;
end $$;
revoke all on function public.mirror_beta_create_practice(text,text,text,text,text,uuid) from public, anon;
grant execute on function public.mirror_beta_create_practice(text,text,text,text,text,uuid) to authenticated;
